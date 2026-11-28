import { wrap } from '../server/vercel';
import { status } from '../server/handlers';
export default wrap(() => status(), 'GET');
