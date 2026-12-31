// Where the client build tools and results live: beside the repository, shared by its worktrees.
// PGR_CLIENT_TOOLS and PGR_CLIENT_BUILDS override the places.
'use strict';
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const common=execFileSync('git',['rev-parse','--path-format=absolute','--git-common-dir'],{cwd:root,encoding:'utf8'}).trim();
const beside=name=>path.join(path.dirname(path.dirname(common)),name);
module.exports={
  root,
  main:path.dirname(common),
  tools:path.resolve(process.env.PGR_CLIENT_TOOLS||beside('client-tools')),
  builds:path.resolve(process.env.PGR_CLIENT_BUILDS||beside('client-builds')),
};
