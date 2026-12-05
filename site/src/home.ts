// Home page: forwards old Tree Editor links (/?start=…) to editor/, otherwise boots the page.
import { editorForward } from './editor-forward';
import { startPage } from './page';

const forward = editorForward(location.search, location.hash);
if (forward !== null) location.replace(new URL(forward, location.href));
else startPage('');
