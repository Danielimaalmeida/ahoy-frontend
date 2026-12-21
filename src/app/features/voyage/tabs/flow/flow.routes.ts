import type { Routes } from '@angular/router';
import { FlowTab } from './flow-tab';

/** Flow: the voyage's phases as a graph, with the chosen phase and the newest log lines beside it. */
export const FLOW_ROUTES: Routes = [
  { path: '', title: 'Flow · Ahoy', component: FlowTab },
];
