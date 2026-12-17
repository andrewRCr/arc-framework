/** lint rules that hold every declared test time limit to a named class and every exception to a stated reason */
import type { Rule, Scope, SourceCode } from "eslint";
import type { CallExpression, Comment, Node } from "estree";

const ruleId = "arc/time-limit-class";
const registrations = new Set([
  "it", "test", "describe", "beforeEach", "afterEach", "aroundEach", "onTestFinished", "onTestFailed",
  "beforeAll", "afterAll", "aroundAll",
]);
const limitNames = new Set(["timeout", "timeoutMs"]);
const typeWrappers = new Set(["TSAsExpression", "TSSatisfiesExpression", "TSNonNullExpression", "TSTypeAssertion"]);

function wrappedExpression(node: Node): Node | undefined {
  if (node.type === "ChainExpression") return node.expression;
  if (typeWrappers.has(node.type) && "expression" in node) return node.expression as Node;
  return undefined;
}

function unwrap(node: Node): Node {
  const expression = wrappedExpression(node);
  return expression === undefined ? node : unwrap(expression);
}

function isNamedCall(node: Node, name: string): boolean {
  if (node.type !== "CallExpression") return false;
  const callee = unwrap(node.callee);
  return callee.type === "Identifier" && callee.name === name;
}

function registrationRoot(node: Node): boolean {
  const callee = unwrap(node);
  if (callee.type === "MemberExpression") return registrationRoot(callee.object);
  if (callee.type === "CallExpression") return registrationRoot(callee.callee);
  return callee.type === "Identifier" && registrations.has(callee.name);
}

function isInsideCalleeChain(node: Rule.Node): boolean {
  const parent = node.parent;
  if (parent === null) return false;
  if (parent.type === "CallExpression") return parent.callee === node;
  if ((parent.type === "MemberExpression" && parent.object === node) || wrappedExpression(parent) === node) {
    return isInsideCalleeChain(parent);
  }
  return false;
}

function registrationLimits(node: CallExpression & Rule.Node): Node[] {
  const callback = node.arguments.findIndex((argument) =>
    argument.type === "ArrowFunctionExpression" || argument.type === "FunctionExpression");
  if (callback === -1 || !registrationRoot(node.callee) || isInsideCalleeChain(node)) return [];
  return node.arguments.slice(callback + 1).filter((argument) => argument.type !== "ObjectExpression");
}

function isLimitKey(key: Node, computed: boolean): boolean {
  if (computed) return false;
  if (key.type === "Identifier") return limitNames.has(key.name);
  return key.type === "Literal" && typeof key.value === "string" && limitNames.has(key.value);
}

function isAbortSignalTimeout(node: CallExpression): boolean {
  const callee = unwrap(node.callee);
  return callee.type === "MemberExpression" && !callee.computed
    && callee.object.type === "Identifier" && callee.object.name === "AbortSignal"
    && callee.property.type === "Identifier" && callee.property.name === "timeout";
}

function initializersForReads(sourceCode: SourceCode): Map<Node, Node[]> {
  const initializers = new Map<Node, Node[]>();
  for (const scope of sourceCode.scopeManager.scopes) {
    for (const variable of scope.variables) indexVariableReads(variable, initializers);
  }
  return initializers;
}

function indexVariableReads(variable: Scope.Variable, initializers: Map<Node, Node[]>): void {
  const values = variable.defs
    .flatMap((definition) => definition.type === "Variable" && definition.node.init != null ? [definition.node.init] : [])
    .filter((value) => !isNamedCall(unwrap(value), "unscaledTimeLimit"));
  if (values.length === 0) return;
  for (const reference of variable.references) {
    if (reference.identifier.type === "Identifier" && reference.isRead()) initializers.set(reference.identifier, values);
  }
}

function pushChildren(node: Node, keys: SourceCode.VisitorKeys, pending: Node[]): void {
  const fields = node as unknown as Record<string, Node | (Node | null)[] | null | undefined>;
  for (const key of keys[node.type] ?? []) {
    const field = fields[key];
    if (Array.isArray(field)) {
      for (const child of field) {
        if (child !== null) pending.push(child);
      }
    } else if (field != null) {
      pending.push(field);
    }
  }
}

function hasInspectableChildren(node: Node): boolean {
  // member implementations and type syntax cannot establish a numeric value here
  return node.type !== "MemberExpression" && !node.type.startsWith("TS") && !isNamedCall(node, "timeLimit");
}

function isBareLimit(limit: Node, initializers: Map<Node, Node[]>, keys: SourceCode.VisitorKeys): boolean {
  const pending = [limit];
  const visited = new Set<Node>();
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const node = unwrap(next);
    if (visited.has(node)) continue;
    visited.add(node);
    if (node.type === "Literal" && typeof node.value === "number") return true;
    if (node.type === "Identifier") {
      pending.push(...(initializers.get(node) ?? []));
    } else if (hasInspectableChildren(node)) {
      pushChildren(node, keys, pending);
    }
  }
  return false;
}

interface DisableDirective {
  type: "disable" | "disable-line" | "disable-next-line" | "enable";
  node: Comment;
  value: string;
  justification: string;
}

function namesTimeLimitRule(value: string): boolean {
  return value.split(",").some((entry) => {
    const name = entry.trim();
    return name === ruleId || name === `"${ruleId}"` || name === `'${ruleId}'`;
  });
}

/** requires a named class for a time limit */
export const timeLimitClassRule: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      bareLimit: "Name a time-limit class through timeLimit(...) or a name bound to it.",
      unscaled: "Use unscaledTimeLimit(...) only for a limit the test checks, under a disable comment for arc/time-limit-class with its reason.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const checked = new Set<Node>();
    let initializers: Map<Node, Node[]> | undefined;

    function checkLimit(node: Node | null | undefined): void {
      if (node == null || checked.has(node) || isNamedCall(unwrap(node), "unscaledTimeLimit")) return;
      checked.add(node);
      initializers ??= initializersForReads(sourceCode);
      if (isBareLimit(node, initializers, sourceCode.visitorKeys)) context.report({ node, messageId: "bareLimit" });
    }

    return {
      CallExpression(node) {
        if (isNamedCall(node, "unscaledTimeLimit")) context.report({ node, messageId: "unscaled" });
        if (isAbortSignalTimeout(node)) checkLimit(node.arguments[0]);
        for (const limit of registrationLimits(node)) checkLimit(limit);
      },
      Property(node) {
        if (node.parent.type === "ObjectExpression" && isLimitKey(node.key, node.computed)) checkLimit(node.value);
      },
      PropertyDefinition(node) {
        if (isLimitKey(node.key, node.computed)) checkLimit(node.value);
      },
      AssignmentPattern(node) {
        if (node.left.type === "Identifier" && limitNames.has(node.left.name)) checkLimit(node.right);
      },
    };
  },
};

/** requires a reason when disabling the time-limit class rule */
export const timeLimitDisableReasonRule: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: { missingReason: "Give the disable comment a -- reason." },
  },
  create(context) {
    return {
      Program() {
        // the ESLint runtime exposes parsed directives even when its SourceCode declaration omits the method
        const sourceCode = context.sourceCode as SourceCode & { getDisableDirectives(): { directives: DisableDirective[] } };
        for (const directive of sourceCode.getDisableDirectives().directives) {
          if (directive.type === "enable" || directive.justification.trim() !== "") continue;
          const { loc } = directive.node;
          if (loc != null && namesTimeLimitRule(directive.value)) context.report({ loc, messageId: "missingReason" });
        }
      },
    };
  },
};
