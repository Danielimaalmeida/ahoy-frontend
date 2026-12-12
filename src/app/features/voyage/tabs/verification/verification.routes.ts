import type { Routes } from '@angular/router';
import { VerificationTab } from './verification-tab';

/** Verification: acceptance evaluation and pull request comment rulings. */
export const VERIFICATION_ROUTES: Routes = [
  { path: '', title: 'Verification · Ahoy', component: VerificationTab },
];
