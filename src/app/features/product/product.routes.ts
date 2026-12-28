import { inject } from '@angular/core';
import { Router, type CanMatchFn, type Routes } from '@angular/router';
import { SetupStore } from '@core/stores/setup-store';
import { ConversationView } from './conversation-view';
import { FeedbackView } from './feedback-view';
import { ProductShell } from './product-shell';

/** Conversations stay admin-only; non-admins (stakeholders) land directly on Stakeholder feedback. */
const productConversationsOnly: CanMatchFn = async () => {
  const setup = inject(SetupStore);
  const router = inject(Router);
  if (setup.setup() === null) await setup.load();
  return setup.setup()?.canEdit === true
    ? true
    : router.parseUrl('/product/feedback');
};

/** Product: Conversations (admin-only) and Stakeholder feedback (open to all allowed Ahoy users). */
export const PRODUCT_ROUTES: Routes = [
  {
    path: '',
    component: ProductShell,
    children: [
      {
        path: 'feedback',
        title: 'Stakeholder feedback · Product · Ahoy',
        component: FeedbackView,
      },
      {
        path: '',
        pathMatch: 'full',
        canMatch: [productConversationsOnly],
        title: 'Product · Ahoy',
        component: ConversationView,
      },
      {
        path: ':id',
        canMatch: [productConversationsOnly],
        title: 'Conversation · Ahoy',
        component: ConversationView,
      },
    ],
  },
];
