import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SmsService } from './sms.service';

// No sms.ir key or template anywhere below: what happens to a code that
// cannot be sent depends only on NODE_ENV and DEMO_MODE.
function makeService(env: Record<string, string | undefined>): SmsService {
  const config = {
    get: (key: string) => env[key],
  } as unknown as ConfigService;
  return new SmsService(config);
}

describe('SmsService without sms.ir', () => {
  const savedDemo = process.env.DEMO_MODE;
  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    log.mockRestore();
    if (savedDemo === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = savedDemo;
  });

  it('prints the code in development', async () => {
    delete process.env.DEMO_MODE;
    const sms = makeService({ NODE_ENV: 'development' });
    expect(sms.canSendOtp).toBe(true);
    await sms.sendOtp('09120000009', '123456');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('123456'));
  });

  it('prints the code on the production demo (DEMO_MODE=true)', async () => {
    process.env.DEMO_MODE = 'true';
    const sms = makeService({ NODE_ENV: 'production' });
    expect(sms.canSendOtp).toBe(true);
    await sms.sendOtp('09120000009', '654321');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('654321'));
  });

  it('never prints the code on a real shop', async () => {
    delete process.env.DEMO_MODE;
    const sms = makeService({ NODE_ENV: 'production' });
    expect(sms.canSendOtp).toBe(false);
    await expect(sms.sendOtp('09120000009', '111222')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(log).not.toHaveBeenCalled();
  });
});
