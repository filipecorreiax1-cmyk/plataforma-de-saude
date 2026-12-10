(() => {
  const form = document.getElementById("qa-bootstrap-form");
  const feedback = document.getElementById("qa-feedback");
  const result = document.getElementById("qa-result");
  const digits = value => value.replace(/\\D/g, "");

  document.getElementById("qa-cpf").addEventListener("input", event => {
    const value = digits(event.target.value).slice(0, 11);
    event.target.value = value;
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    feedback.className = "";
    feedback.textContent = "Validando e criando a conta de teste…";

    const payload = {
      name: document.getElementById("qa-name").value.trim(),
      email: document.getElementById("qa-email").value.trim(),
      cpf: digits(document.getElementById("qa-cpf").value),
      phone: document.getElementById("qa-phone").value.trim(),
      password: document.getElementById("qa-password").value
    };

    try {
      const response = await fetch("/api/qa/bootstrap-admin", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-QA-Bootstrap-Token": document.getElementById("qa-token").value
        },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Não foi possível concluir a configuração.");

      form.hidden = true;
      document.getElementById("qa-account").textContent =
        data.administrator.name + " · " + data.administrator.email;
      document.getElementById("qa-mfa-key").textContent = data.twoFactor.manualKey;
      result.hidden = false;
      feedback.textContent = data.message;
      document.getElementById("qa-password").value = "";
      document.getElementById("qa-token").value = "";
    } catch (error) {
      feedback.className = "qa-error";
      feedback.textContent = error.message;
      button.disabled = false;
    }
  });
})();
