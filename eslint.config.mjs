import next from "eslint-config-next";
const config = [...next, { ignores: [".next/**", "node_modules/**", "screenshots/**", "archive/**"] }];
export default config;
