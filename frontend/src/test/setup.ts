import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// A busy machine takes longer to load a screen; what is waited for still has to come.
configure({ asyncUtilTimeout: 5000 });

// JSDOM lacks dialog methods. Playwright checks native focus and modal behavior.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event('close'));
};
