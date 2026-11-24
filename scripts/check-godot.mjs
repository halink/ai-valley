import {godotLocal} from './godot-local.mjs';

try{
 const {run}=godotLocal();
 // A clean checkout has no imported resources yet. The normal incremental
 // scan prepares only missing/changed assets before checking script preloads.
 run('import',['--editor','--path','godot-client','--import']);
 run('script-check',['--path','godot-client','--check-only','--script','res://main.gd']);
 console.log('Godot script check passed.');
}catch(error){console.error(error.message);process.exitCode=1;}
