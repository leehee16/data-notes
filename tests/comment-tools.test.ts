// deno test --config supabase/functions/mcp/deno.json tests/comment-tools.test.ts
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { workspaceServer } from "../supabase/functions/mcp/server.ts";
import assert from "node:assert/strict";

Deno.test("코멘트 MCP 등록부와 도구 권한·사칭·커서·상태 전환", async () => {
  const id = "12345678-1234-4234-a234-123456789abc";
  const created_at = "2026-12-30T00:00:00.123456+00:00";
  const calls: unknown[] = [];
  let enabled = false;
  const server = workspaceServer({
    rpc(name: string, args: unknown) {
      calls.push([name, args]);
      return {data: enabled};
    },
    schema(area: string) {
      assert.equal(area, "blog");
      return {rpc(name: string, args: unknown) {
        calls.push([name, args]);
        return {data: name === "list_pending_comments" ? [{id, created_at}, {id: "older"}] : {id}};
      }};
    },
  });
  const [client, transport] = InMemoryTransport.createLinkedPair();
  await server.connect(transport);
  await client.start();
  let seq = 0;
  async function call(name: string, args: Record<string, unknown>) {
    // deno-lint-ignore no-explicit-any
    const response = Promise.withResolvers<any>();
    client.onmessage = value => response.resolve(value);
    await client.send({jsonrpc: "2.0", id: ++seq, method: "tools/call", params: {name, arguments: args}});
    return await response.promise;
  }
  try {
    const input = {id, thread_revision: 2};
    assert.ok((await call("resolve_comment", input)).result.isError);
    assert.deepEqual(calls, [["tool_allowed", {p_tool: "resolve_comment"}]]);
    enabled = true;
    const spoof = await call("reopen_comment", {...input, actor: "someone"});
    assert.ok(spoof.error || spoof.result.isError);
    assert.equal(calls.length, 1);
    const result = await call("list_pending_comments", {limit: 1});
    const {next} = JSON.parse(result.result.content[0].text);
    assert.deepEqual(next, {id, created_at});
    await call("list_pending_comments", {limit: 1, cursor: next});
    assert.deepEqual(calls.at(-1), ["list_pending_comments", {p_limit: 2, p_before: created_at, p_id: id}]);
    for (const name of ["resolve_comment", "reopen_comment"]) {
      await call(name, input);
      assert.deepEqual(calls.slice(-2), [["tool_allowed", {p_tool: name}],
        ["set_comment_resolved", {p_comment: id, p_revision: 2, p_resolved: name === "resolve_comment"}]]);
    }
  } finally {
    await server.close();
    await client.close();
  }
});
