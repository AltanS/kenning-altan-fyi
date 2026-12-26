/**
 * Invite command: print a sign-up link for one mail address.
 */
import type { Command } from 'commander';

export function registerInviteCommand(program: Command): void {
  program.command('invite').description('Create a sign-up link for one address');
}
