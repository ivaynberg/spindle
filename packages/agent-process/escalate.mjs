// Outlive an abrupt server exit during the grace period. Never reload a PID from disk.
const group = -Number(process.argv[2]);
if (!Number.isSafeInteger(group) || group >= -1) process.exit(1);
const deadline = Number(process.argv[3]);
const timer = setInterval(() => {
  try {
    const expired = Date.now() >= deadline;
    process.kill(group, expired ? "SIGKILL" : 0);
    if (expired) clearInterval(timer);
  } catch {
    clearInterval(timer);
  }
}, 40);
