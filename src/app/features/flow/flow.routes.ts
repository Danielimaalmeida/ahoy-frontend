import type { Routes } from '@angular/router';
import { FlowPage } from './flow-page';

/** In progress (`/`): the team's stories from ready to delivered, and whose turn it is on each. */
export const FLOW_ROUTES: Routes = [
  { path: '', title: 'In progress · Ahoy', component: FlowPage },
];
