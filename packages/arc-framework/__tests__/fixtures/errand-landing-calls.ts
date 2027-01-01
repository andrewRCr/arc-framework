/**
 * each call that an Errand's landing sent to a remote or to the host, with how often, in the last build that let no merge
 * be given ahead (5d4a53ce00). `landByAsking` made the run there and named the calls, as it does for the build under
 * test. a change that is meant to alter these calls for every project alters this list with it.
 */
export const CALLS_BEFORE_GIVEN_AHEAD = {
  "gh api --paginate --slurp repos/owner/repo/rules/branches/main?per_page=100": 3,
  "gh api graphql --raw-field query=query repository mergeQueue ref branchProtectionRule refUpdateRule --raw-field owner=owner --raw-field name=repo --raw-field branch=main --raw-field ref=refs/heads/main": 1,
  "gh api repos/owner/repo": 2,
  "gh api repos/owner/repo/branches/main": 3,
  "gh api repos/owner/repo/commits/<id>": 2,
  "gh api repos/owner/repo/pulls/42": 16,
  "gh api repos/owner/repo/pulls/42/merge --method PUT --raw-field sha=<id> --raw-field merge_method=merge": 1,
  "gh pr checks 42 --repo owner/repo --required --json name,state,bucket,link": 2,
  "gh pr create --repo owner/repo --base main --head <branch> --title Land the fix --body-file <clone>/.git/body.txt --draft": 1,
  "gh pr list --repo owner/repo --state all --head <branch> --limit 100 --json number,url,state,baseRefName,headRefName,headRefOid": 10,
  "gh pr list --repo owner/repo --state all --search <id> --limit 100 --json number,url,state,baseRefName,headRefName,headRefOid": 4,
  "gh pr ready 42 --repo owner/repo": 1,
  "gh pr view 42 --repo owner/repo --json number,url,state,isDraft": 1,
  "gh repo view --json nameWithOwner": 3,
  "gh repo view --json nameWithOwner,defaultBranchRef": 1,
  "git -c reftable.lockTimeout=5000 -c core.filesRefLockTimeout=5000 -c remote.origin.negotiationInclude= fetch --refmap= --no-tags --no-filter --no-write-fetch-head --prune --no-prune-tags --show-forced-updates --porcelain --verbose --negotiation-tip=refs/arc/work/* --negotiation-tip=refs/arc/project/* --stdin -- origin": 3,
  "git fetch -- origin +refs/heads/<branch>:refs/arc/tmp/errand-close/<scratch>": 1,
  "git fetch --prune origin": 1,
  "git fetch origin +refs/heads/main:refs/remotes/origin/main": 5,
  "git ls-remote --heads origin refs/heads/<branch>": 8,
  "git push origin --force-with-lease=refs/heads/<branch>:<id> :refs/heads/<branch>": 1,
} as const;
