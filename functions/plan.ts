import { wrap } from '../server/vercel';
import { plan } from '../server/handlers';
export default wrap(plan as any, 'POST');
