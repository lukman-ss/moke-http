import { expect } from 'chai';
import { sanitizeErrorMessage } from '../src/errors/handler.js';

describe('Error Sanitization', () => {
  it('should strip password values', () => {
    expect(sanitizeErrorMessage('password=secret123')).to.equal('password=***');
    expect(sanitizeErrorMessage("PASSWORD: 'mysecret'")).to.equal("PASSWORD=***'");
    expect(sanitizeErrorMessage('SECRET=abc123')).to.equal('SECRET=***');
  });

  it('should strip database URLs with credentials', () => {
    expect(sanitizeErrorMessage('postgres://user:pass123@localhost:5432/db'))
      .to.equal('postgres://user:***@localhost:5432/db');
    expect(sanitizeErrorMessage('mysql://admin:secret@127.0.0.1:3306/mydb'))
      .to.equal('mysql://admin:***@127.0.0.1:3306/mydb');
    expect(sanitizeErrorMessage('https://api:token123@example.com/v1'))
      .to.equal('https://api:***@example.com/v1');
  });

  it('should strip access tokens', () => {
    expect(sanitizeErrorMessage('token=sk_live_abc123xyz'))
      .to.equal('token=***');
    expect(sanitizeErrorMessage('API_KEY=secret_key_value'))
      .to.equal('API_KEY=***');
    expect(sanitizeErrorMessage('credential: access-token-xyz'))
      .to.equal('credential=***');
  });

  it('should preserve non-sensitive messages', () => {
    expect(sanitizeErrorMessage('Database connection failed')).to.equal('Database connection failed');
    expect(sanitizeErrorMessage('User not found with id 123')).to.equal('User not found with id 123');
    expect(sanitizeErrorMessage('')).to.equal('');
    expect(sanitizeErrorMessage(null as unknown as string)).to.equal('');
  });

  it('should handle multiple sensitive patterns', () => {
    const msg = 'Failed to connect: postgres://admin:secret@db.local:5432/db token=sk-12345';
    const sanitized = sanitizeErrorMessage(msg);
    expect(sanitized).to.contain('admin:***');
    expect(sanitized).to.contain('token=***');
  });

  it('should handle mixed case variations', () => {
    expect(sanitizeErrorMessage('PASSWORD=abc')).to.contain('PASSWORD=***');
    expect(sanitizeErrorMessage('Password=abc')).to.contain('Password=***');
    expect(sanitizeErrorMessage('password=abc')).to.contain('password=***');
  });

  it('should handle private key patterns', () => {
    expect(sanitizeErrorMessage('private_key=-----BEGIN RSA')).to.contain('private_key=*** RSA');
  });

  it('should not crash on non-string input', () => {
    expect(sanitizeErrorMessage(123 as unknown as string)).to.equal('');
    expect(sanitizeErrorMessage(undefined as unknown as string)).to.equal('');
  });
});
