import http from 'node:http';

export interface RawReply {
  status: number;
  /** Set instead of a status when the server reset or never answered. */
  failure?: string;
}

/**
 * One keep-alive TCP connection to the test server, as a browser holds one: requests on it run in order.
 * Lets a test see what a rejected upload leaves behind on the connection itself, which fetch's pool hides.
 */
export class RawConnection {
  private readonly agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  private readonly url: URL;

  constructor(baseUrl: string, private readonly cookie: string) {
    this.url = new URL(baseUrl);
  }

  send(method: string, path: string, timeoutMs: number, body?: Buffer, contentType?: string): Promise<RawReply> {
    return new Promise(resolve => {
      const headers: Record<string, string> = { cookie: `musheet_session=${this.cookie}` };
      if (contentType) headers['content-type'] = contentType;
      const request = http.request(
        { host: this.url.hostname, port: this.url.port, method, path, headers, agent: this.agent },
        response => {
          response.resume();
          response.on('end', () => resolve({ status: response.statusCode! }));
        },
      );
      request.setTimeout(timeoutMs, () => {
        request.destroy();
        resolve({ status: 0, failure: `no answer within ${timeoutMs}ms` });
      });
      request.on('error', error => resolve({ status: 0, failure: String(error) }));
      request.end(body);
    });
  }

  close() {
    this.agent.destroy();
  }
}
