// Just past the 16 MB that failopen keeps.
const block = 'x'.repeat(1024 * 1024);
for (let count = 0; count < 17; count += 1) process.stdout.write(block);
