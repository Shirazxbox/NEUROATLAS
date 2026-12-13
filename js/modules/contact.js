/* ==========================================================================
   NEUROATLAS — Contact Form (Web3Forms + Timeout), Validation & Email Obfuscation
   Owner action required: verify Allowed Domains & Spam Protection in Web3Forms dashboard.
   ========================================================================== */

(function () {
  "use strict";

  const NEURO = window.NEURO;
  const { DATA, t, showToast, dismissToast } = NEURO;

  const WEB3FORMS_KEY = "35999110-eef8-4007-8e28-a1307dcf5439";
  const GITHUB_REPO_URL = "https://github.com/Shirazxbox/NEUROATLAS";
  const EMAIL_PARTS = ["nargesbayat2012", "gmail", "com"];
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const SUBMIT_TIMEOUT_MS = 12000;
  const CONTACT_TOAST_ID = "contact-form-error";

  function clearContactToast() {
    if (typeof dismissToast === "function") {
      dismissToast(CONTACT_TOAST_ID);
    }
  }

  const ghBtn = document.getElementById("githubProfileBtn");
  if (ghBtn) ghBtn.href = GITHUB_REPO_URL;

  const statCh = document.getElementById("statChapters");
  const statSrc = document.getElementById("statSources");
  if (statCh && DATA.CHAPTERS && DATA.CHAPTERS.length) {
    statCh.textContent = String(DATA.CHAPTERS.length);
  }
  if (statSrc && DATA.SOURCES && DATA.SOURCES.length) {
    statSrc.textContent = String(DATA.SOURCES.length);
  }

  function applyAccurateShieldCopy() {
    const lang = NEURO.getLang();
    const copy = {
      en: {
        title: "Obfuscated Email Display (Fallback Only)",
        desc: "The owner's address is split in client JavaScript to reduce basic HTML scraping—note that obfuscation is not bot-proof. Please use the Web3Forms contact form on the left as the primary anti-spam channel.",
        btn: "Reveal Obfuscated Address"
      },
      fa: {
        title: "نمایش مبهم‌سازی‌شده ایمیل (فقط جایگزین)",
        desc: "نشانی ایمیل برای کاهش برداشت خودکار در HTML خام به‌صورت تکه‌تکه در جاوااسکریپت سمت کلاینت نگهداری می‌شود؛ مبهم‌سازی ضدربات قطعی نیست. لطفاً برای ارسال پیام از فرم تماس سمت مقابل به‌عنوان مسیر اصلی استفاده کنید.",
        btn: "نمایش نشانی مبهم‌سازی‌شده"
      },
      tr: {
        title: "Gizlenmiş E-posta Gösterimi (Yedek Yol)",
        desc: "E-posta adresi ham HTML taramasını azaltmak için istemci JavaScript kodunda bölünmüştür; ancak bu yalnızca gizlemedir ve botlara karşı kesin koruma sağlamaz. Ana iletişim kanalı olarak yandaki formu kullanın.",
        btn: "Gizlenmiş Adresi Göster"
      }
    }[lang] || {};

    const titleEl = document.querySelector('[data-i18n="shieldTitle"]');
    const descEl = document.querySelector('[data-i18n="shieldDesc"]');
    const btnEl = document.getElementById("revealEmailBtn");
    if (titleEl && copy.title) titleEl.textContent = copy.title;
    if (descEl && copy.desc) descEl.textContent = copy.desc;
    if (btnEl && copy.btn) btnEl.textContent = copy.btn;
  }

  function timeoutErrorMessage() {
    const lang = NEURO.getLang();
    if (lang === "fa") return "زمان ارسال پیام تمام شد. لطفاً دوباره تلاش کنید.";
    if (lang === "tr") return "Gönderim zaman aşımına uğradı. Lütfen tekrar deneyin.";
    return "Form submission timed out. Please try again.";
  }

  let isSubmitting = false;
  const contactForm = document.getElementById("contactForm");
  if (contactForm) {
    ["contactName", "contactEmail", "contactMsg"].forEach((fieldId) => {
      const el = document.getElementById(fieldId);
      if (!el) return;
      el.addEventListener("input", () => {
        clearContactToast();
        const st = document.getElementById("contactStatus");
        if (st && st.dataset.error === "1") {
          st.textContent = "";
          delete st.dataset.error;
          st.removeAttribute("role");
        }
      });
    });

    contactForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (isSubmitting) return;

      const botCheck = document.getElementById("botcheck");
      if (botCheck && botCheck.checked) return;

      const categoryEl = document.getElementById("contactCategory");
      const nameEl = document.getElementById("contactName");
      const emailEl = document.getElementById("contactEmail");
      const msgEl = document.getElementById("contactMsg");
      const btn = document.getElementById("contactSubmitBtn");
      const st = document.getElementById("contactStatus");

      const name = (nameEl && nameEl.value.trim()) || "";
      const email = (emailEl && emailEl.value.trim()) || "";
      const message = (msgEl && msgEl.value.trim()) || "";
      const category = (categoryEl && categoryEl.value) || "General";

      if (name.length < 2 || message.length < 10 || (email && !EMAIL_RE.test(email))) {
        showToast(t("cInvalidToast"), "error", { id: CONTACT_TOAST_ID });
        if (st) {
          st.dataset.error = "1";
          st.setAttribute("role", "alert");
          st.textContent = t("cInvalidToast");
        }
        return;
      }

      clearContactToast();
      isSubmitting = true;
      if (btn) btn.disabled = true;
      if (st) {
        delete st.dataset.error;
        st.removeAttribute("role");
        st.textContent = t("cSending");
      }

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), SUBMIT_TIMEOUT_MS);

      try {
        const res = await fetch("https://api.web3forms.com/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            access_key: WEB3FORMS_KEY,
            subject: "NEUROATLAS: " + category,
            name: name.slice(0, 120),
            email: email || "noreply@web3forms.com",
            message: message.slice(0, 3000)
          }),
          signal: ctrl.signal
        });
        const data = await res.json();
        if (res.ok && data.success) {
          clearContactToast();
          if (st) {
            delete st.dataset.error;
            st.removeAttribute("role");
            st.textContent = t("cSent");
          }
          showToast(t("cSent"));
          e.target.reset();
        } else {
          const errMsg = "Error: " + (data.message || "Request failed");
          if (st) {
            st.dataset.error = "1";
            st.setAttribute("role", "alert");
            st.textContent = errMsg;
          }
          showToast(errMsg, "error", { id: CONTACT_TOAST_ID });
        }
      } catch (err) {
        const msg = ctrl.signal.aborted || (err && err.name === "AbortError")
          ? timeoutErrorMessage()
          : t("cNetErr");
        if (st) {
          st.dataset.error = "1";
          st.setAttribute("role", "alert");
          st.textContent = msg;
        }
        showToast(msg, "error", { id: CONTACT_TOAST_ID });
      } finally {
        clearTimeout(timer);
        isSubmitting = false;
        if (btn) btn.disabled = false;
      }
    });
  }

  const revealEmailBtn = document.getElementById("revealEmailBtn");
  const copyEmailBtn = document.getElementById("copyEmailBtn");
  const emailBox = document.getElementById("emailRevealBox");

  if (revealEmailBtn && emailBox) {
    revealEmailBtn.addEventListener("click", () => {
      emailBox.textContent = `${EMAIL_PARTS[0]} [at] ${EMAIL_PARTS[1]} [dot] ${EMAIL_PARTS[2]}`;
      emailBox.classList.remove("hidden");
      if (copyEmailBtn) copyEmailBtn.classList.remove("hidden");
    });
  }

  if (copyEmailBtn) {
    copyEmailBtn.addEventListener("click", () => {
      if (!navigator.clipboard) return;
      navigator.clipboard
        .writeText(`${EMAIL_PARTS[0]}@${EMAIL_PARTS[1]}.${EMAIL_PARTS[2]}`)
        .then(() => {
          copyEmailBtn.textContent = t("copiedWord");
          showToast(t("copiedWord"));
          setTimeout(() => {
            copyEmailBtn.textContent = t("copyEmailBtn");
          }, 1500);
        })
        .catch(() => {});
    });
  }

  NEURO.registerModule("contact", {
    onLanguageChange: applyAccurateShieldCopy
  });

  applyAccurateShieldCopy();
})();