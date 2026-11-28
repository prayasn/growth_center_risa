import { wrap } from '../server/vercel';
import { chatHandler } from '../server/chatHandler';
export default wrap(chatHandler, 'POST');
