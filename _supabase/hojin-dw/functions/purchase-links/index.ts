// 예전 구매 표를 지우면서 비움 (2026-12-26). 삭제해도 됨.
Deno.serve(() => new Response("gone", { status: 410 }));
