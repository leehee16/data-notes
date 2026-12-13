import {brandSymbol} from './brand-symbol';

export default function BrandSymbol({size, motion, label}) {
  return <span className="brand-symbol-slot" dangerouslySetInnerHTML={{__html: brandSymbol({size, motion, label})}}/>;
}
