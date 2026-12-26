/**
 * Content commands: check the course, the word list and the sentence bank, and build their packs.
 *
 * They read files only. No subcommand may open the database or call the API.
 */
import type { Command } from 'commander';

export function registerContentCommands(program: Command): void {
  program.command('content').description('Check and build the course content');
}
