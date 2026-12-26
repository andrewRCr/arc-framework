/** lint rules that hold every declared test time limit to a named class and every exception to a stated reason */
import type { Rule, Scope, SourceCode } from "eslint";
import type { CallExpression, Comment, Node } from "estree";

const ruleId = "arc/time-limit-class";
// a case or suite takes its limit after its name and body; a hook takes it after its body
const caseRegistrations = new Set(["it", "test", "describe"]);
const hookRegistrations = new Set([
  "beforeEach", "afterEach", "aroundEach", "onTestFinished", "onTestFailed", "beforeAll", "afterAll", "aroundAll",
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

function registrationRoot(node: Node): string | undefined {
  const callee = unwrap(node);
  if (callee.type === "MemberExpression") return registrationRoot(callee.object);
  if (callee.type === "CallExpression") return registrationRoot(callee.callee);
  if (callee.type === "TaggedTemplateExpression") return registrationRoot(callee.tag);
  return callee.type === "Identifier" ? callee.name : undefined;
}

function isInsideCalleeChain(node: Rule.Node): boolean {
  const parent = node.parent;
  if (parent === null) return false;
  if (parent.type === "CallExpression") return parent.callee === node;
  if ((parent.type === "MemberExpression" && parent.object === node) || wrappedExpression(parent) === node
    || (parent.type === "TaggedTemplateExpression" && parent.tag === node)) {
    return isInsideCalleeChain(parent);
  }
  return false;
}

function registrationLimits(node: CallExpression & Rule.Node): Node[] {
  const root = registrationRoot(node.callee);
  if (root === undefined || isInsideCalleeChain(node)) return [];
  let position: number;
  if (hookRegistrations.has(root)) position = 1;
  else if (caseRegistrations.has(root) && node.arguments[1]?.type !== "ObjectExpression") position = 2;
  else return [];
  const limit = node.arguments[position];
  return limit === undefined || limit.type === "ObjectExpression" || limit.type === "SpreadElement" ? [] : [limit];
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

function isPoll(node: CallExpression): boolean {
  const callee = unwrap(node.callee);
  if (callee.type !== "MemberExpression" || callee.computed) return false;
  const { object, property } = callee;
  if (object.type !== "Identifier" || property.type !== "Identifier") return false;
  return (object.name === "vi" && (property.name === "waitFor" || property.name === "waitUntil"))
    || (object.name === "expect" && property.name === "poll");
}

function pollTimeouts(optionsArgument: Node | undefined): Node[] | undefined {
  if (optionsArgument === undefined) return [];
  const options = unwrap(optionsArgument);
  if (options.type !== "ObjectExpression") return undefined;
  return options.properties.flatMap(property => {
    if (property.type !== "Property") return [];
    const { key, computed, value } = property;
    const timeout = key.type === "Identifier" ? !computed && key.name === "timeout"
      : key.type === "Literal" && key.value === "timeout";
    return timeout ? [value] : [];
  });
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

const functionTypes = new Set(["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"]);

function hasInspectableChildren(node: Node): boolean {
  // member implementations, function bodies and type syntax cannot establish a numeric value here
  return node.type !== "MemberExpression" && !functionTypes.has(node.type) && !node.type.startsWith("TS")
    && !isNamedCall(node, "timeLimit");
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
      missingPollTimeout: 'Pass { timeout: timeLimit("<class>") } to set the poll deadline.',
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
        if (isPoll(node)) {
          const limits = pollTimeouts(node.arguments[1]);
          if (limits?.length === 0) context.report({ node, messageId: "missingPollTimeout" });
          for (const limit of limits ?? []) checkLimit(limit);
        }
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
