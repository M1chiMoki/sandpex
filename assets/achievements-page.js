import {init,subscribe,installHeader,state} from './common.js?v=78';
import {achievementsPage} from './profile-next.js?v=83';
installHeader();let rendered=null;subscribe(()=>{if(!state.ready)return;const key=[state.user?.id||'anon',state.profile?.id||'',state.admin,state.error||''].join(':');if(key===rendered)return;rendered=key;achievementsPage()});init();
