import {init,subscribe,installHeader,state} from './common.js?v=78';
import {achievementsPage} from './profile-next.js?v=83';
installHeader();subscribe(()=>{if(state.ready)achievementsPage()});init();
