import type { Logger } from "pino";

const REVALIDATE_TIMEOUT_MS = 5_000;

export interface SiteNotifier {
  notifyContentChanged(): Promise<void>;
}

export class NoopSiteNotifier implements SiteNotifier {
  async notifyContentChanged(): Promise<void> {
    // Instant refresh is not configured; nothing to notify.
  }
}

export interface HttpSiteNotifierOptions {
  siteOrigin: string;
  revalidateSecret: string;
  logger: Logger;
  fetchImpl?: typeof fetch;
}

export class HttpSiteNotifier implements SiteNotifier {
  private readonly endpoint: string;
  private readonly revalidateSecret: string;
  private readonly logger: Logger;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpSiteNotifierOptions) {
    const normalizedOrigin = options.siteOrigin.replace(/\/+$/, "");
    this.endpoint = `${normalizedOrigin}/revalidate`;
    this.revalidateSecret = options.revalidateSecret;
    this.logger = options.logger;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async notifyContentChanged(): Promise<void> {
    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: "POST",
        headers: {
          "x-revalidate-secret": this.revalidateSecret,
        },
        signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
      });

      if (!response.ok) {
        this.logger.warn(
          { statusCode: response.status },
          "content.revalidate.failed",
        );
      }
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "UnknownError";
      this.logger.warn({ errorName }, "content.revalidate.failed");
    }
  }
}
