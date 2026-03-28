import { runQuizLoop } from "./cli.js";

try {
  if (process.argv.slice(2).includes("--telegram")) {
    const { runTelegramBot } = await import("./telegram-client.js");
    await runTelegramBot();
  } else {
    await runQuizLoop();
  }
} catch (error) {
  if (error instanceof Error && error.message === "__STOP__") {
    console.log("\nStopped.");
    process.exit(130);
  }

  console.error(`\nError: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
