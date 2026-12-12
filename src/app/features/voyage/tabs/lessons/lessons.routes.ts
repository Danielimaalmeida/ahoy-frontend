import type { Routes } from '@angular/router';
import { LessonsTab } from './lessons-tab';

/** Lessons & rules: post-voyage knowledge review and content-repository patch. */
export const LESSONS_ROUTES: Routes = [
  { path: '', title: 'Lessons & rules · Ahoy', component: LessonsTab },
];
