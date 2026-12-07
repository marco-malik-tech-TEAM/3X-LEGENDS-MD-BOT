# plugins/ — apni commands yahan daalo

Is folder (ya `commands/`, ya kisi bhi apne folder) mein koi `.js` file daalo — bot use **khud pehchan leta hai**:
command chalti hai, `.menu` / `.help` mein aati hai, `.settings` aur admin panel → **Commands** tab mein dikhti hai.
Restart ki zaroorat nahi (restart par bhi sab apne aap wapas load hota hai).

Sabse aasan tareeka: admin panel → Files → jis folder mein ho wahan **⚡ New Command**.

```js
/* @3x-command */
module.exports = {
    name: 'hello',            // .hello
    aliases: ['hi'],          // .hi bhi chalega
    category: 'FUN',          // menu ka section (naya naam = naya section)
    desc: 'Hello bolo',
    ownerOnly: false, groupOnly: false, adminOnly: false,
    async run(sock, chatId, message, ctx) {
        await ctx.reply('Hello ' + (ctx.text || 'dost') + '!');   // ctx.args = shabdon ki list
    },
};
```
Galat (error wali) file bot ko kharab nahi karti — wo bas skip hoti hai aur admin panel mein error dikhta hai.
