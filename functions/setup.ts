import { wrap } from '../server/vercel';
import { setup } from '../server/handlers';
export default wrap(setup as any, 'POST');
