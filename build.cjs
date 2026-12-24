// Rebuild from this tree. Install the exact versions in BUILD.md before running.
const es=require('esbuild');
const nodePaths=(process.env.NODE_PATH || '').split(require('node:path').delimiter).filter(Boolean);
const {outputFiles}=es.buildSync({write:false,nodePaths,entryPoints:['src/ui.jsx'],outfile:'desktop/plugin.js',bundle:true,charset:'utf8',format:'esm',target:'chrome125',jsx:'automatic',loader:{'.css':'text'},legalComments:'inline',external:['@hermes/plugin-sdk','react','react/jsx-runtime']});
// Keep esbuild's source comments reproducible with out-of-tree dependencies.
const bundle=outputFiles[0].text.replace(/^\/\/ .*\/node_modules\/(lucide-react|fflate)\//gm, '// node_modules/$1/');
require('node:fs').writeFileSync(outputFiles[0].path,bundle);
