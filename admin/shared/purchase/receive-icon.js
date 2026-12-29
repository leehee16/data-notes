// 받음: 닫힌 상자, 받으면 열린 상자와 체크. 글자 없이 모양으로만 말한다(이름은 버튼의 aria-label)
import {icon} from '../../design/ui.js';

const WAITING = 'M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9M7.7 5.3l8.5 4.5';
const RECEIVED = 'M4 11.5V20h16v-8.5M4 11.5 1.8 7.8h7.4L12 11.5l2.8-3.7h7.4L20 11.5zM8.8 15.6l2.3 2.2 4.2-4.2';
export const receiveIcon = received => icon(received ? RECEIVED : WAITING);
