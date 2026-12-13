const fs = require("fs");

async function fetchAllRepos(username, headers) {
  const repos = [];
  let page = 1;

  while (true) {
    const res = await fetch(
      `https://api.github.com/users/${username}/repos?per_page=100&page=${page}`,
      { headers }
    );

    if (!res.ok) {
      throw new Error(`GitHub API error (${res.status}): ${await res.text()}`);
    }

    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;

    repos.push(...batch);
    if (batch.length < 100) break;
    page += 1;
  }

  return repos;
}

async function main() {
  const username = "Mayalarasu";
  const headers = {
    "User-Agent": `${username}-profile-chart`,
    Accept: "application/vnd.github+json"
  };

  if (process.env.GH_TOKEN) {
    headers.Authorization = `token ${process.env.GH_TOKEN}`;
  }

  const repos = await fetchAllRepos(username, headers);
  const langBytes = {};

  const languageMaps = await Promise.all(
    repos
      .filter((repo) => !repo.fork && repo.languages_url)
      .map(async (repo) => {
        const langRes = await fetch(repo.languages_url, { headers });
        if (!langRes.ok) return {};
        return langRes.json();
      })
  );

  for (const data of languageMaps) {
    for (const [lang, bytes] of Object.entries(data)) {
      if (typeof bytes === "number") {
        langBytes[lang] = (langBytes[lang] || 0) + bytes;
      }
    }
  }

  const sorted = Object.entries(langBytes).sort((a, b) => b[1] - a[1]);
  if (sorted.length === 0) {
    console.log("No language data found; skipping README update.");
    return;
  }

  const topEntries = sorted.slice(0, 5);
  const otherBytes = sorted.slice(5).reduce((sum, [, val]) => sum + val, 0);
  if (otherBytes > 0) {
    topEntries.push(["Other", otherBytes]);
  }

  const labels = topEntries.map(([lang]) => lang);
  const values = topEntries.map(([, val]) => val);

  // ⭐ Lavender palettes
  const darkColors = [
    "#cba6f7", "#a084e8", "#d6ccff", "#f5c2e7", "#b4befe", "#cdd6f4"
  ];

  const lightColors = [
    "#6b4de6", "#8b6cf0", "#b9a7ff", "#e0d4ff", "#cdb4ff", "#a084e8"
  ];

  function createChart(colors, textColor, bg) {
    const config = {
      type: "doughnut",
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: colors.slice(0, labels.length),
          borderWidth: 1
        }]
      },
      options: {
        plugins: {
          legend: {
            labels: { color: textColor }
          }
        }
      }
    };

    return `https://quickchart.io/chart?v=3&c=${encodeURIComponent(
      JSON.stringify(config)
    )}&backgroundColor=${encodeURIComponent(bg)}`;
  }

  const darkChart = createChart(darkColors, "#cdd6f4", "#0d1117");
  const lightChart = createChart(lightColors, "#4b4453", "#faf4ff");

  const content = `
## 💜 Language Donut Chart

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="${darkChart}">
    <source media="(prefers-color-scheme: light)" srcset="${lightChart}">
    <img src="${darkChart}" width="400" alt="Language Donut Chart">
  </picture>
</p>
`;

  // Replace only section between markers
  const readme = fs.readFileSync("README.md", "utf-8");
  const start = "<!--START_LANG_CHART-->";
  const end = "<!--END_LANG_CHART-->";

  const startIdx = readme.indexOf(start);
  const endIdx = readme.indexOf(end);

  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error("Missing or invalid LANG_CHART markers in README.md");
  }

  const updated =
    readme.slice(0, startIdx + start.length) +
    content +
    readme.slice(endIdx);

  fs.writeFileSync("README.md", updated);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
