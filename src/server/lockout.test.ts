import { describe, expect, it } from 'vitest';
import { lockKey, Lockout } from './lockout.ts';

const MIN = 60_000;

describe('Lockout', () => {
  it("four failures don't lock", () => {
    const lockout = new Lockout();
    for (let i = 0; i < 4; i++) lockout.fail('1.2.3.4', i * 1000);
    expect(lockout.isLocked('1.2.3.4', 4000)).toBe(false);
  });

  it('the fifth locks for 10 minutes, then unlocks', () => {
    const lockout = new Lockout();
    for (let i = 0; i < 5; i++) lockout.fail('1.2.3.4', i * 1000);
    expect(lockout.isLocked('1.2.3.4', 4000)).toBe(true);
    expect(lockout.isLocked('1.2.3.4', 4000 + 10 * MIN - 1)).toBe(true);
    expect(lockout.isLocked('1.2.3.4', 4000 + 10 * MIN)).toBe(false);
    // Unlocked with a clean slate: one more wrong password doesn't lock it again.
    lockout.fail('1.2.3.4', 4000 + 10 * MIN);
    expect(lockout.isLocked('1.2.3.4', 4000 + 10 * MIN)).toBe(false);
  });

  it("failures older than the window don't count", () => {
    const lockout = new Lockout();
    for (let i = 0; i < 4; i++) lockout.fail('1.2.3.4', 0);
    lockout.fail('1.2.3.4', 10 * MIN);
    expect(lockout.isLocked('1.2.3.4', 10 * MIN)).toBe(false);
    // The last one still counts: four more lock.
    for (let i = 0; i < 4; i++) lockout.fail('1.2.3.4', 11 * MIN);
    expect(lockout.isLocked('1.2.3.4', 11 * MIN)).toBe(true);
  });

  it("one IP's failures don't lock another", () => {
    const lockout = new Lockout();
    for (let i = 0; i < 5; i++) lockout.fail('1.2.3.4', 0);
    expect(lockout.isLocked('1.2.3.4', 0)).toBe(true);
    expect(lockout.isLocked('5.6.7.8', 0)).toBe(false);
  });

  it('forgets addresses that never come back, so memory stays bounded', () => {
    const lockout = new Lockout();
    for (let i = 0; i < 100; i++) lockout.fail(`once ${i}`, 0);
    for (let i = 0; i < 5; i++) lockout.fail('locked', 0);
    expect(lockout.size).toBe(101);
    lockout.fail('later', 10 * MIN);
    expect(lockout.size).toBe(1);
  });
});

describe('lockKey', () => {
  it('counts an IPv6 /64 as one address, however it is written, and each IPv4 address as its own', () => {
    expect(lockKey('2001:db8:1:2::1')).toBe(lockKey('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'));
    expect(lockKey('2001:DB8:1:2:3:4:5:6')).toBe(lockKey('2001:db8:1:2::'));
    expect(lockKey('2001:db8:1:2::1')).not.toBe(lockKey('2001:db8:1:3::1'));
    expect(lockKey('2001:db8::1')).toBe(lockKey('2001:db8:0:0:9::'));
    expect(lockKey('1.2.3.4')).toBe('1.2.3.4');
    expect(lockKey('1.2.3.4')).not.toBe(lockKey('1.2.3.5'));
    // An IPv4 address as a socket listening on both gives it: not all of IPv4 under one key.
    expect(lockKey('::ffff:1.2.3.4')).toBe('1.2.3.4');
    expect(lockKey('::ffff:1.2.3.5')).toBe('1.2.3.5');
  });
});
