const repeat = (count, render) => Array.from({length: count}, (_, i) => render(i));

// 기능 줄의 작은 그림. 커서를 올리면 하는 일을 움직여 보여 준다. 모양은 split.css.
export default function FeatureArt({kind}) {
  switch (kind) {
    case 'clipboard':
      return <div className="tile-art">
        {repeat(3, i => <span key={'b' + i} className="clip-bin" style={{top: `${22 + i * 19}%`}}/>)}
        {repeat(3, i => <span key={'c' + i} className={`clip-chip c${i + 1}`}/>)}
      </div>;
    case 'timeline':
      return <div className="tile-art timeline-art"><div className="timeline-rail">
        {repeat(24, i => <span key={i} className="tile-line" style={{width: `${45 + (i * 37) % 40}%`}}/>)}
      </div></div>;
    case 'things':
      return <div className="tile-art things-art">
        <span/><span/><span/>
      </div>;
    case 'worklog':
      return <div className="tile-art worklog-art">
        <span className="tile-line" style={{width:'68%'}}/>
        <span className="tile-line" style={{width:'48%'}}/>
        <span className="tile-line"/>
      </div>;
    case 'notes':
      return <div className="tile-art notes-art">
        {[92, 78, 86, 54].map((width, i) => <span key={i} className="tile-line" style={{'--grow': `${width}%`}}/>)}
      </div>;
    case 'garden':
      return <div className="tile-art garden-art">
        {repeat(28, i => <span key={i} style={{transitionDelay: `${(i * 53) % 600}ms`}}/>)}
      </div>;
    default:
      return null;
  }
}
