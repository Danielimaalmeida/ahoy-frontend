/** The state of the live event stream: connected, trying again, or given up (the page is not updating itself). */
export type LiveState = 'live' | 'reconnecting' | 'offline';

/** The signed-in person the shell's navigation shows (avatar, name, e-mail). */
export interface ShellUser {
  readonly email: string;
  readonly initials: string;
  readonly name?: string;
}
