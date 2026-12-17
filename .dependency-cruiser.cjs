/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Evita dependencias circulares entre módulos del proyecto.",
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: "domain-must-be-pure",
      severity: "error",
      comment:
        "El núcleo de dominio (src/domain) no debe depender de aplicación, adaptadores, bootstrap ni librerías externas.",
      from: { path: "^src/domain" },
      to: {
        pathNot: "^src/domain",
      },
    },
    {
      name: "application-must-not-depend-on-adapters-or-bootstrap",
      severity: "error",
      comment:
        "La capa de aplicación (src/application) solo puede depender de sí misma y de src/domain.",
      from: { path: "^src/application" },
      to: {
        path: "^src/(adapters|bootstrap|app\\.ts|main\\.ts)",
      },
    },
    {
      name: "application-must-not-import-infra-packages",
      severity: "error",
      comment:
        "La capa de aplicación no debe acoplarse a Express, PostgreSQL ni dotenv.",
      from: { path: "^src/application" },
      to: {
        dependencyTypes: ["npm"],
      },
    },
    {
      name: "adapters-in-must-not-depend-on-adapters-out-or-bootstrap",
      severity: "error",
      comment:
        "Los adaptadores primarios (HTTP) no deben importar adaptadores secundarios ni bootstrap.",
      from: { path: "^src/adapters/in" },
      to: {
        path: "^src/(adapters/out|bootstrap)",
      },
    },
    {
      name: "adapters-out-must-not-depend-on-adapters-in-or-bootstrap",
      severity: "error",
      comment:
        "Los adaptadores secundarios no deben depender de adaptadores primarios ni de bootstrap.",
      from: { path: "^src/adapters/out" },
      to: {
        path: "^src/(adapters/in|bootstrap)",
      },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      mainFields: ["module", "main", "types", "typings"],
    },
    reporterOptions: {
      dot: {
        collapsePattern: "^node_modules/(@[^/]+/[^/]+|[^/]+)",
        theme: {
          graph: {
            splines: "ortho",
            rankdir: "LR",
          },
          modules: [
            {
              criteria: { source: "^src/domain" },
              attributes: { fillcolor: "#d9f7be", color: "#389e0d" },
            },
            {
              criteria: { source: "^src/application" },
              attributes: { fillcolor: "#bae7ff", color: "#096dd9" },
            },
            {
              criteria: { source: "^src/adapters/in" },
              attributes: { fillcolor: "#fff1b8", color: "#d48806" },
            },
            {
              criteria: { source: "^src/adapters/out" },
              attributes: { fillcolor: "#ffd6e7", color: "#c41d7f" },
            },
            {
              criteria: { source: "^src/(bootstrap|app\\.ts|main\\.ts)" },
              attributes: { fillcolor: "#efdbff", color: "#531dab" },
            },
          ],
        },
      },
    },
  },
};
