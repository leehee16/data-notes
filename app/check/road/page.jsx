import {Shell} from '../../Shell';
import ArticleNotes from '../../notes/[slug]/ArticleNotes';
import ArticleBlocks from '../../notes/[slug]/ArticleBlocks';
import {body as make} from '../cases';
export const dynamic='force-dynamic';
export default async function Check({searchParams}){
  const {c='long',frame,h='760',touch}=await searchParams;
  if(frame)return <iframe title="f" src={`/check/${frame.startsWith('r')?'reader':'road'}?c=${c}${touch?'&touch=1':''}`} style={{width:frame.replace('r','')+'px',height:h+'px',border:'1px solid #555'}}/>;
  const body=await make(c);
  const shape=['reading', body.withNotes && 'reading-wide', body.withNotes && body.road.kind === 'names' && 'reading-road'].filter(Boolean).join(' ');
  return <Shell>{touch&&<style>{'.road-open{display:block!important}'}</style>}<link rel="stylesheet" href="/admin-assets/vendor/katex/katex.css" precedence="default"/><article className={shape}><p><small>확인용 · 2026-12-26 · Claude</small></p><h1>1%만 찾는데 왜 절반 가까이 읽을까</h1>
  {body.withNotes?<ArticleNotes paragraphs={body.paragraphs} road={body.road}/>:<ArticleBlocks parts={body.paragraphs.map(p=>p.html)} road={body.road}/>}</article></Shell>;
}
