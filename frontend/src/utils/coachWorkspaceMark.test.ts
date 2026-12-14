import { afterEach, describe, expect, it } from 'vitest';
import { watchCoachWorkspace } from './coachWorkspaceMark';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('watchCoachWorkspace', () => {
  let stop = () => {};
  afterEach(() => {
    stop();
    document.body.innerHTML = '';
    delete document.body.dataset.workspace;
  });

  it('marks the body while a coach workspace is on the page', async () => {
    stop = watchCoachWorkspace();
    expect(document.body.dataset.workspace).toBeUndefined();
    const page = document.createElement('div');
    page.className = 'fade-in coach-page coach-workspace';
    document.body.append(page);
    await flush();
    expect(document.body.dataset.workspace).toBe('coach');
    page.remove();
    await flush();
    expect(document.body.dataset.workspace).toBeUndefined();
  });

  it('follows a class switched on an element already on the page', async () => {
    const page = document.createElement('div');
    page.className = 'util-page';
    document.body.append(page);
    stop = watchCoachWorkspace();
    page.className = 'util-page coach-workspace';
    await flush();
    expect(document.body.dataset.workspace).toBe('coach');
  });
});
