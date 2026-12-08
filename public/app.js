const resourceSelect = document.querySelector("#resource");
const form = document.querySelector("#booking-form");
const message = document.querySelector("#message");

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Request failed.");
  return body;
}

async function loadResources() {
  const { resources } = await api("/api/resources");
  document.querySelector("#resource-count").textContent =
    `${resources.length} available`;
  resourceSelect.innerHTML = resources.map(resource =>
    `<option value="${resource.id}">${resource.name} - ${resource.location}</option>`
  ).join("");
  document.querySelector("#resource-list").innerHTML = resources.map(resource => `
    <article class="card">
      <h3>${escapeHtml(resource.name)}</h3>
      <p class="meta">${escapeHtml(resource.category)} · ${escapeHtml(resource.location)}</p>
      <p>Capacity: ${resource.capacity}</p>
    </article>
  `).join("");
}

async function loadBookings() {
  const { bookings } = await api("/api/bookings?status=confirmed");
  document.querySelector("#booking-list").innerHTML = bookings.length
    ? bookings.map(booking => `
      <article class="booking">
        <h3>${escapeHtml(booking.resource_name)}</h3>
        <p class="meta">${formatDate(booking.start_time)} – ${formatDate(booking.end_time)}</p>
        <p>${escapeHtml(booking.requester_name)} · ${escapeHtml(booking.purpose)}</p>
      </article>
    `).join("")
    : '<p class="meta">No active bookings.</p>';
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value;
  return element.innerHTML;
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  message.textContent = "";
  try {
    await api("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resourceId: Number(resourceSelect.value),
        requesterName: document.querySelector("#requester").value,
        purpose: document.querySelector("#purpose").value,
        startTime: document.querySelector("#start").value,
        endTime: document.querySelector("#end").value
      })
    });
    form.reset();
    message.style.color = "#027a48";
    message.textContent = "Booking confirmed.";
    await Promise.all([loadResources(), loadBookings()]);
  } catch (error) {
    message.style.color = "#b42318";
    message.textContent = error.message;
  }
});

await Promise.all([loadResources(), loadBookings()]);
