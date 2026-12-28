// 이 계정이 글 관리에서 할 수 있는 것. access: 이 메뉴의 권한(auth-session.js의 accessTo)
//   manage: 모든 글을 고치고 공개, 카테고리, 묶음, 휴지통까지 / write: 새 글을 쓰고 제 글만 고친다 / read: 읽기만
// edits(글의 쓴 사람 key): 그 글을 고칠 수 있는지. 막는 것은 DB의 규칙이고, 여기서는 못 하는 버튼을 감춘다.
export async function editorRights(client, access) {
  const manage = access === 'manage';
  if (access !== 'write') return {manage, create:manage, edits:() => manage};
  const {data, error} = await client.schema('blog').rpc('login_writer');
  if (error || !data) throw error ?? new Error('unknown account');
  return {manage, create:true, edits:writer => writer === data};
}
