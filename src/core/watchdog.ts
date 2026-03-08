export class CrashWatchdog {
  private relaunchRequested = false;

  requestRelaunch(_reason: string): boolean {
    if (this.relaunchRequested) return false;
    this.relaunchRequested = true;
    return true;
  }
}
