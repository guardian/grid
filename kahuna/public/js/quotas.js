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

// The colour the browser paints a <meter> in, exposed so it can be read from the DOM rather
// than from the meter's shadow root.
//
// The browser splits the meter's range into three regions using `low` and `high`, then
// compares the region holding `value` with the region holding `optimum`:
//   - the same region as the optimum       -> green (optimum)
//   - the region next to the optimum's     -> amber (suboptimal)
//   - two regions away from the optimum    -> red   (even less good)
//
// The meter's own properties are read, rather than the numbers it was rendered with, because
// the browser has already clamped them between its min and max.
const meterColour = (meter) => {
    const { low, high, optimum, value } = meter;

    // Lower values are better. The quotas page always lands here: it sets no optimum, so the
    // browser puts it halfway along the meter, below `low` (quota - 2) for quotas above 4.
    if (optimum < low) {
        if (value <= low) {
            return "green";
        }
        if (value <= high) {
            return "amber";
        }
        return "red";
    }

    // Higher values are better.
    if (optimum > high) {
        if (value >= high) {
            return "green";
        }
        if (value >= low) {
            return "amber";
        }
        return "red";
    }

    // The optimum sits between low and high, so the middle is best and either end is only
    // suboptimal; there is no red region.
    if (value >= low && value <= high) {
        return "green";
    }
    return "amber";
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
