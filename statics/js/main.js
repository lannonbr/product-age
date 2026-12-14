// replace no-js class with js class which allows us to write css that targets non-js or js enabled users separately
document.body.classList.replace("no-js", "js");

const basePath = document
  .querySelector("meta[name='basePath']")
  .getAttribute("content");

async function sendRequest(method, path, body) {
  const options = { method };
  if (body !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }

  const resp = await fetch(`${basePath}/${path}`, options);
  if (!resp.ok) {
    const error = await resp.json().catch(() => ({}));
    throw new Error(error.message || `Request failed (${resp.status})`);
  }
}

function setupEditing() {
  const dialog = document.getElementById("productDialog");
  const form = document.getElementById("productForm");
  const title = document.getElementById("productDialogTitle");
  const fields = form.querySelector("fieldset");
  const deleteMessage = document.getElementById("deleteMessage");
  const errorMessage = form.querySelector(".form-error");
  const cancelButton = document.getElementById("productDialogCancel");
  const submitButton = form.querySelector("button[type='submit']");
  let action;

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
  }

  function openDialog(product = {}) {
    action = product.action ?? "add";
    const deleting = action === "delete";
    form.reset();
    showError("");
    fields.hidden = fields.disabled = deleting;
    deleteMessage.hidden = !deleting;
    deleteMessage.querySelector("strong").textContent = product.name ?? "";
    if (deleting) {
      dialog.setAttribute("aria-describedby", deleteMessage.id);
    } else {
      dialog.removeAttribute("aria-describedby");
    }

    const [heading, submitLabel] = {
      add: ["Add product", "Add product"],
      edit: ["Edit product", "Save changes"],
      delete: ["Delete product?", "Delete product"],
    }[action];
    title.textContent = heading;
    submitButton.textContent = submitLabel;
    submitButton.classList.toggle("danger", deleting);
    form.elements.id.value = product.id ?? "";
    form.elements.name.value = product.name ?? "";
    form.elements.purchaseDate.value = product.purchaseDate ?? "";
    form.elements.purchasePrice.value = product.purchasePrice ?? "";
    dialog.showModal();
  }

  document
    .getElementById("addProductButton")
    .addEventListener("click", () => openDialog());

  cancelButton.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", (event) => {
    if (submitButton.disabled) event.preventDefault();
  });

  document
    .querySelector("#tableContainer tbody")
    .addEventListener("click", (event) => {
      const button = event.target.closest("button[data-action]");
      if (button) openDialog(button.dataset);
    });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");

    const { id, ...product } = Object.fromEntries(new FormData(form));
    const path = `products/${encodeURIComponent(id)}`;
    const label = submitButton.textContent;
    submitButton.textContent = action === "delete" ? "Deleting…" : "Saving…";
    cancelButton.disabled = submitButton.disabled = true;
    try {
      if (action === "delete") {
        await sendRequest("DELETE", path);
      } else if (action === "edit") {
        await sendRequest("PUT", path, product);
      } else {
        await sendRequest("POST", "products", product);
      }
      window.location.reload();
    } catch (error) {
      showError(error.message);
      submitButton.textContent = label;
      cancelButton.disabled = submitButton.disabled = false;
    }
  });
}

async function run() {
  const { Chart } = await import("chart.js/auto");
  const colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
  const data = await fetch(`${basePath}/products`).then((resp) => {
    return resp.json();
  });

  function getThemeColors() {
    const styles = getComputedStyle(document.documentElement);

    return {
      grid: styles.getPropertyValue("--chart-grid-color").trim(),
      text: styles.getPropertyValue("--text-color").trim(),
    };
  }

  function chartOptions() {
    const colors = getThemeColors();

    return {
      responsive: true,
      maintainAspectRatio: true,
      resizeDelay: 0,
      scales: {
        x: {
          grid: { color: colors.grid },
          ticks: { color: colors.text },
        },
        y: {
          border: { color: colors.grid },
          grid: { color: colors.grid },
          ticks: { color: colors.text },
        },
      },
      plugins: {
        legend: { labels: { color: colors.text } },
      },
    };
  }

  let groupByWeekPrice = new Map();
  let weekPriceVals = [
    ["under $1.00", 0, 1],
    ["under $5.00", 1, 5],
    ["under $10.00", 5, 10],
    ["under $20.00", 10, 20],
    ["under $50.00", 20, 50],
    ["over $50.00", 50],
  ];

  for (let vals of weekPriceVals) {
    if (vals.length == 3) {
      groupByWeekPrice.set(
        vals[0],
        data.products.filter(
          (item) =>
            parseFloat(item.weeklyCost) >= vals[1] &&
            parseFloat(item.weeklyCost) < vals[2],
        ).length,
      );
    } else {
      groupByWeekPrice.set(
        vals[0],
        data.products.filter((item) => parseFloat(item.weeklyCost) >= vals[1])
          .length,
      );
    }
  }

  let groupByAge = new Map();
  let ageVals = [
    ["under half a year", 0, 180],
    ["under 1 year", 180, 365],
    ["under 2 years", 365, 730],
    ["under 3 years", 730, 1095],
    ["under 4 years", 1095, 1460],
    ["under 5 years", 1460, 1825],
    ["over 5 years", 1825],
  ];

  for (let vals of ageVals) {
    if (vals.length == 3) {
      groupByAge.set(
        vals[0],
        data.products.filter(
          (item) =>
            parseFloat(item.days) >= vals[1] && parseFloat(item.days) < vals[2],
        ).length,
      );
    } else {
      groupByAge.set(
        vals[0],
        data.products.filter((item) => parseFloat(item.days) >= vals[1]).length,
      );
    }
  }

  let weeklyCostChart = document.getElementById("weeklyCostChart");
  let weeklyCostChartInstance = new Chart(weeklyCostChart, {
    type: "bar",
    data: {
      labels: [...groupByWeekPrice.keys()],
      datasets: [
        {
          label: "weekly price",
          data: [...groupByWeekPrice.values()],
        },
      ],
    },
    options: chartOptions(),
  });

  let ageChart = document.getElementById("ageChart");
  let ageChartInstance = new Chart(ageChart, {
    type: "bar",
    data: {
      labels: [...groupByAge.keys()],
      datasets: [
        {
          label: "Age",
          data: [...groupByAge.values()],
        },
      ],
    },
    options: chartOptions(),
  });

  colorScheme.addEventListener("change", () => {
    for (let chart of [weeklyCostChartInstance, ageChartInstance]) {
      chart.options = chartOptions();
      chart.update();
    }
  });
}

setupEditing();
run();
