import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { PullHistory } from "@spindle/api-contracts";

type Pull = PullHistory["items"][number];
export const fields =
  "id number title state headRefName headRefOid baseRefName headRepository { nameWithOwner } mergeQueueEntry { id }";
const exec = promisify(execFile);
export class RateLimited extends Error {}
export function graphqlData(stdout: string, partial: boolean) {
  const result = JSON.parse(stdout);
  for (const error of result.errors ?? []) {
    if (error.type === "RATE_LIMITED" || /rate limit/i.test(error.message)) throw new RateLimited();
    const [field, index] = error.path ?? [];
    if (
      !partial ||
      field !== "nodes" ||
      !Number.isInteger(index) ||
      !Array.isArray(result.data?.nodes)
    )
      throw Error();
    result.data.nodes[index] = null;
  }
  if (!result.data) throw Error();
  return result.data;
}
export async function graphql(query: string, variables: Record<string, string>, partial = false) {
  const args = ["api", "--hostname", "github.com", "graphql", "-f", `query=${query}`];
  for (const [key, value] of Object.entries(variables)) args.push("-f", `${key}=${value}`);
  try {
    const { stdout } = await exec("gh", args, {
      timeout: 20000,
      maxBuffer: 8388608,
      env: { ...process.env, GH_PROMPT_DISABLED: "1" },
    }).catch((error) => {
      if (/rate limit/i.test(error.stderr)) throw new RateLimited();
      if (partial && error.stdout) return { stdout: String(error.stdout) };
      throw error;
    });
    return graphqlData(stdout, partial);
  } catch (error) {
    if (error instanceof RateLimited) throw error;
    throw Error("Cannot verify pull requests. Check gh access and reconnect.");
  }
}
type Result = {
  id: string;
  number: number;
  title: string;
  state: string;
  headRefName: string;
  headRefOid: string;
  baseRefName: string;
  mergeQueueEntry: unknown;
  headRepository: { nameWithOwner: string } | null;
};
export function normalize(repo: string, p: Result): Pull {
  if (
    !p?.id ||
    !Number.isSafeInteger(p.number) ||
    !p.title ||
    !p.headRefName ||
    !p.baseRefName ||
    !/^[a-f0-9]{40}$/.test(p.headRefOid) ||
    !["OPEN", "CLOSED", "MERGED"].includes(p.state) ||
    p.mergeQueueEntry === undefined
  )
    throw Error("Incomplete GitHub pull request.");
  return {
    repo,
    node: p.id,
    number: p.number,
    title: p.title,
    branch: p.headRefName,
    head: p.headRefOid,
    target: p.baseRefName,
    state:
      p.state === "MERGED"
        ? "Merged"
        : p.state === "CLOSED"
          ? "Closed"
          : p.mergeQueueEntry
            ? "Queued"
            : "Open",
  };
}
export async function findPull(repo: string, selector: number | string) {
  const [owner, name] = repo.split("/");
  const single = typeof selector === "number";
  const selection = single
    ? `pullRequest(number:${selector}){${fields}}`
    : `pullRequests(first:50,headRefName:$branch,orderBy:{field:CREATED_AT,direction:DESC}){nodes{${fields}}}`;
  const query = `query($owner:String!,$name:String!${single ? "" : ",$branch:String!"}){repository(owner:$owner,name:$name){id nameWithOwner ${selection}}}`;
  const { repository: r } = await graphql(
    query,
    single ? { owner, name } : { owner, name, branch: selector },
  );
  if (!r?.id || r.nameWithOwner.toLowerCase() !== repo) throw Error("Repository identity changed.");
  if (single && !r.pullRequest)
    throw Error("Pull request unavailable. Check the repository and PR number.");
  const nodes: Result[] = single
    ? [r.pullRequest]
    : r.pullRequests.nodes.filter(
        (p: Result) =>
          p.headRepository?.nameWithOwner.toLowerCase() === repo && p.headRefName === selector,
      );
  const items = nodes.map((p) => normalize(repo, p));
  if (single && items[0].number !== selector) throw Error("Unexpected PR number.");
  return { repository: String(r.id), items };
}
export async function openPull(
  repo: string,
  repository: string,
  branch: string,
  target: string,
  title: string,
  body: string,
) {
  const { createPullRequest } = await graphql(
    `mutation($repository:ID!,$branch:String!,$target:String!,$title:String!,$body:String!){createPullRequest(input:{repositoryId:$repository,headRefName:$branch,baseRefName:$target,title:$title,body:$body}){pullRequest{${fields} repository{id}}}}`,
    { repository, branch, target, title, body },
  );
  const result = createPullRequest.pullRequest;
  if (
    result.repository.id !== repository ||
    result.headRefName !== branch ||
    result.baseRefName !== target
  )
    throw Error("Unexpected pull request identity.");
  return normalize(repo, result);
}
export async function reopenPull(node: string) {
  const result = await graphql(
    "mutation($id:ID!){reopenPullRequest(input:{pullRequestId:$id}){pullRequest{id state}}}",
    { id: node },
  );
  const pr = result.reopenPullRequest?.pullRequest;
  if (pr?.id !== node || pr.state !== "OPEN") throw Error("Reopen unverified.");
}

export async function usesQueue(p: Pull) {
  const { node } = await graphql(
    "query($id:ID!,$branch:String!){node(id:$id){... on PullRequest{repository{mergeQueue(branch:$branch){id}}}}}",
    { id: p.node, branch: p.target },
  );
  const queue = node?.repository?.mergeQueue;
  if (queue !== null && !queue?.id) throw Error("Cannot verify the merge queue.");
  return Boolean(queue);
}
export async function submitMerge(p: Pull, queued: boolean) {
  const operation = queued ? "enqueuePullRequest" : "mergePullRequest";
  await graphql(
    `mutation($id:ID!,$head:GitObjectID!){${operation}(input:{pullRequestId:$id,expectedHeadOid:$head}){clientMutationId}}`,
    { id: p.node, head: p.head },
  );
}
