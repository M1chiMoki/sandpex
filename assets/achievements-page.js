import {init,subscribe,installHeader,state} from './common.js?v=78';
import {achievementsPage} from './profile-next.js?v=82';
installHeader();subscribe(()=>{if(state.ready)achievementsPage()});init();
