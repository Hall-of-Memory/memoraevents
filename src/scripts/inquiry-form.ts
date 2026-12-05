import {
  buildInquirySubmission,
  createInquiryController,
  type InquiryOutcome,
} from '../lib/inquiry-form';
import { reconcilePackageSelection } from '../lib/package-projection';

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      theme: 'dark';
      size: 'flexible';
      retry: 'auto';
      'refresh-expired': 'auto';
      callback(token: string): void;
      'expired-callback'(): void;
      'timeout-callback'(): void;
      'error-callback'(code: string): boolean;
    },
  ): string;
  reset(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile-api]');
    const script = existing ?? document.createElement('script');
    const complete = () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error('Turnstile API did not initialize.'));
    };

    script.addEventListener('load', complete, { once: true });
    script.addEventListener('error', () => reject(new Error('Turnstile API failed to load.')), {
      once: true,
    });
    if (!existing) {
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.defer = true;
      script.dataset.turnstileApi = 'true';
      document.head.append(script);
    }
  });
}

function initializeInquiryForm(form: HTMLFormElement) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const buttonIdle = form.querySelector<HTMLElement>('[data-submit-idle]');
  const buttonBusy = form.querySelector<HTMLElement>('[data-submit-busy]');
  const errorStatus = form.querySelector<HTMLElement>('[data-form-error]');
  const successStatus = form.querySelector<HTMLElement>('[data-form-success]');
  const turnstileContainer = form.querySelector<HTMLElement>('[data-turnstile-container]');
  const turnstileStatus = form.querySelector<HTMLElement>('[data-turnstile-status]');
  const offerSelect = form.querySelector<HTMLSelectElement>('[data-offer-select]');
  const packageSelect = form.querySelector<HTMLSelectElement>('[data-package-select]');
  const endpoint = form.dataset.apiUrl ?? '';
  const siteKey = form.dataset.turnstileSiteKey ?? '';

  // Fail closed even if the server-rendered contract regresses: the form may
  // become submit-capable only after this initializer has bound its handler.
  if (button) button.disabled = true;

  if (
    !button ||
    !buttonIdle ||
    !buttonBusy ||
    !errorStatus ||
    !successStatus ||
    !turnstileContainer ||
    !turnstileStatus ||
    !offerSelect ||
    !endpoint ||
    !siteKey
  ) {
    return;
  }

  const packageOptions = Array.from(
    packageSelect?.querySelectorAll<HTMLOptionElement>('option[data-offer-id]') ?? [],
  );
  const packageBindings = packageOptions.map((option) => ({
    id: option.value,
    offerId: option.dataset.offerId ?? '',
  }));
  const syncPackageSelect = () => {
    if (!packageSelect) return;
    const projection = reconcilePackageSelection(
      packageBindings,
      offerSelect.value,
      packageSelect.value,
    );
    const availableIds = new Set(projection.availableIds);
    for (const option of packageOptions) {
      const available = availableIds.has(option.value);
      option.hidden = !available;
      option.disabled = !available;
    }
    if (packageSelect.value !== projection.selectedPackageId) {
      packageSelect.value = projection.selectedPackageId;
    }
    packageSelect.disabled = availableIds.size === 0;
  };
  const requestedOffer = new URLSearchParams(location.search).get('produkt');
  if (requestedOffer && Array.from(offerSelect.options).some(option => option.value === requestedOffer)) {
    offerSelect.value = requestedOffer;
  }
  offerSelect.addEventListener('change', syncPackageSelect);
  syncPackageSelect();

  let token = '';
  let verificationUnavailable = false;
  let turnstile: TurnstileApi | undefined;
  let widgetId: string | undefined;

  const clearFeedback = () => {
    errorStatus.hidden = true;
    errorStatus.textContent = '';
    successStatus.hidden = true;
    successStatus.textContent = '';
  };
  const focusTurnstile = () => {
    const frame = turnstileContainer.querySelector<HTMLIFrameElement>('iframe');
    (frame ?? turnstileContainer).focus();
  };
  const publish = (outcome: InquiryOutcome, focus = true) => {
    if (outcome.code === 'duplicate-ignored') return;
    clearFeedback();
    const target = outcome.ok ? successStatus : errorStatus;
    target.textContent = outcome.message;
    target.hidden = false;
    if (!focus) return;
    if (outcome.focus === 'turnstile') focusTurnstile();
    else if (outcome.focus === 'status') target.focus();
  };

  const controller = createInquiryController(endpoint, {
    setSubmitting(submitting) {
      form.setAttribute('aria-busy', String(submitting));
      if (form.hasAttribute('data-configurator-inquiry')) {
        form.dispatchEvent(new CustomEvent('memora:inquiry-submitting', {
          bubbles: true, detail: { submitting },
        }));
      }
      button.disabled = submitting || form.dataset.received === 'true';
      buttonIdle.hidden = submitting;
      buttonBusy.hidden = !submitting;
    },
    publish,
    renewVerification() {
      token = '';
      if (turnstile && widgetId) turnstile.reset(widgetId);
    },
    resetAfterSuccess() {
      if (form.hasAttribute('data-configurator-inquiry')) {
        // Keep the completed customer selection and success receipt visible;
        // the user must not accidentally submit the same wizard again.
        form.dataset.received = 'true';
        form.dispatchEvent(new Event('memora:inquiry-received', { bubbles: true }));
        return;
      }
      form.reset();
      syncPackageSelect();
    },
  });

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    // A received inquiry is final for this wizard; Enter must not re-send it.
    if (form.dataset.received === 'true') return;
    clearFeedback();
    if (verificationUnavailable) {
      publish({
        ok: false,
        code: 'human-verification-unavailable',
        focus: 'turnstile',
        message:
          'Die Sicherheitsprüfung ist vorübergehend nicht verfügbar. Bitte warte kurz und versuche es erneut.',
      });
      return;
    }
    const submission = buildInquirySubmission(new FormData(form), token);
    void controller.submit(submission);
  };
  form.addEventListener('submit', handleSubmit);

  // This is the only bootstrap transition from SSR-disabled to interactive.
  // Missing config/elements or an exception before package synchronization or
  // handler binding leaves the form inert and prevents a native GET fallback.
  button.disabled = false;

  let verificationStarted = false;
  const startVerification = () => {
    if (verificationStarted) return;
    verificationStarted = true;
    turnstileStatus.textContent = 'Sicherheitsprüfung wird geladen …';
    void loadTurnstile()
      .then((api) => {
        turnstile = api;
        turnstileStatus.textContent = 'Sicherheitsprüfung bereit.';
        widgetId = api.render(turnstileContainer, {
          sitekey: siteKey,
          theme: 'dark',
          size: 'flexible',
          retry: 'auto',
          'refresh-expired': 'auto',
          callback(value) {
            verificationUnavailable = false;
            token = value;
            turnstileStatus.textContent = 'Sicherheitsprüfung abgeschlossen.';
          },
          'expired-callback'() {
            token = '';
            turnstileStatus.textContent = 'Die Sicherheitsprüfung ist abgelaufen und wird erneuert.';
          },
          'timeout-callback'() {
            token = '';
            turnstileStatus.textContent = 'Die Sicherheitsprüfung braucht länger. Bitte versuche sie erneut.';
          },
          'error-callback'() {
            verificationUnavailable = true;
            token = '';
            turnstileStatus.textContent = 'Die Sicherheitsprüfung ist vorübergehend nicht verfügbar.';
            publish(
              {
                ok: false,
                code: 'human-verification-unavailable',
                focus: 'turnstile',
                message:
                  'Die Sicherheitsprüfung ist vorübergehend nicht verfügbar. Bitte warte kurz und versuche es erneut.',
              },
              false,
            );
            return true;
          },
        });
      })
      .catch(() => {
        verificationUnavailable = true;
        token = '';
        turnstileStatus.textContent = 'Die Sicherheitsprüfung konnte nicht geladen werden.';
        publish(
          {
            ok: false,
            code: 'human-verification-unavailable',
            focus: 'turnstile',
            message:
              'Die Sicherheitsprüfung ist vorübergehend nicht verfügbar. Bitte lade die Seite später neu.',
          },
          false,
        );
      });
  };

  turnstileStatus.textContent = 'Sicherheitsprüfung wird beim Erreichen des Formulars geladen.';
  form.addEventListener('focusin', startVerification, { once: true });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        startVerification();
      },
      { rootMargin: '300px 0px' },
    );
    observer.observe(form);
  } else {
    startVerification();
  }
}

// Draft preview contains only a disabled event-field group; selecting the requested
// product from its allow-listed options has no storage or network side effects.
for (const select of document.querySelectorAll<HTMLSelectElement>('[data-demo-inquiry-disabled] [data-offer-select]')) {
  const product = new URLSearchParams(location.search).get('produkt');
  if (product && Array.from(select.options).some(option => option.value === product)) select.value = product;
}
document.querySelectorAll<HTMLFormElement>('form[data-inquiry-form]').forEach(initializeInquiryForm);
