import { IMPRINT_CONFIG } from '@acme-ds/components';

/**
 * The imprint `ds-header` shows. ACME Group business applications must have one, and the header throws without it.
 * The phone number is a placeholder until the team has a real one.
 */
export const IMPRINT_PROVIDER = {
  provide: IMPRINT_CONFIG,
  useValue: {
    phone: '+49 89 00000000',
    electronicContact: 'fio@list.acme.com',
  },
};
