const mediaApiUri = document.querySelector('link[rel="media-api-uri"').href;
const usageUri = mediaApiUri + 'usage/quotas';

const show = (content) => {
    document.getElementById("root").innerHTML = content;
};

const renderSupplier = (name, entry) => {
    const usage = entry.usage ? entry.usage.count : "unknown";
    const quota = entry.quota ? entry.quota.count : "unknown";

    const warning = `– <span style="color: red"> quota exceeded</span>`;
    const encouragement = `- <span style="color: green"> quota not full</span>`;
    const meter = `<meter low="${quota - 2}" high="${quota - 1}" max="${quota}" value=${usage}>B</meter>`;

    return `
        <tr>
            <th colspan="3">
                <h3>${name}  ${entry.exceeded ? warning : encouragement}</h3>
            </th>
        </tr>
        <tr>
            <td>
                Usages:
            </td>
            <td>
                ${usage}/${quota}
            </td>
            <td>
                ${(typeof quota === "number" && typeof usage === "number") ? meter : ""}
            </td>
        </tr>
    `;
};

// Mirrors the browser's meter gauge regions (optimum/suboptimal/even less good) so the
// colour the browser paints is exposed in the DOM, outside the meter's shadow root.
const meterColour = ({ low, high, optimum, value }) => {
    if (optimum < low) {
        return value <= low ? "green" : value <= high ? "amber" : "red";
    }
    if (high < optimum) {
        return value >= high ? "green" : value >= low ? "amber" : "red";
    }
    return low <= value && value <= high ? "green" : "amber";
};

fetch(usageUri, { credentials: "include" })
    .then(r => r.json())
    .then(r => r.data.store)
    .then(r => {
        const entries = Object.keys(r).map(name => renderSupplier(name, r[name]));
        show(`<ul>${entries.join("\n")}</ul>`);
        document.querySelectorAll("#root meter").forEach(meter => {
            meter.dataset.colour = meterColour(meter);
        });
    }).catch(err => {
        console.log(err);
        show("Error getting quotas. Are you logged in?");
    });
