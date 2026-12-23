import { commandDefinitions } from "../apps/bot/dist/commands.js";

function validateOptions(options = [], path = "command") {
  let optionalSeen = false;
  const names = new Set();
  for (const option of options) {
    if (names.has(option.name)) throw new Error(`${path}: duplicate option ${option.name}`);
    names.add(option.name);
    if (option.type === 1 || option.type === 2) {
      validateOptions(option.options ?? [], `${path}.${option.name}`);
      continue;
    }
    if (option.required === true) {
      if (optionalSeen) throw new Error(`${path}: required option "${option.name}" appears after an optional option.`);
    } else {
      optionalSeen = true;
    }
  }
}

for (const command of commandDefinitions) validateOptions(command.options ?? [], `/${command.name}`);
process.stdout.write(`Validated ${commandDefinitions.length} Discord slash commands.\n`);