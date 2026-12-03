import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  {
    ignores: [".next/**", "apps/*/.next/**", "coverage/**", "playwright-report/**", "test-results/**"],
  },
  ...nextVitals,
  ...nextTypescript,
  {
    // 나눈 API 모듈(`lib/api/<이름>/`)은 진입점(`lib/api/<이름>.ts`)으로만 가져온다.
    // 모듈을 새로 나누면 ignores에 그 진입점·폴더를, group에 상대 경로 한 쌍을 더한다.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/api/students.ts", "src/lib/api/students/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/api/*/*", "**/lib/api/*/*", "**/api/students/*", "./students/*"],
              message: "나눈 API 모듈은 진입점(@/lib/api/<이름>)으로 가져오세요.",
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
