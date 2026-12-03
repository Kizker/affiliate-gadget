const { Client } = require('ssh2');

const conn = new Client();
const config = {
  host: process.env.VPS_HOST,
  port: 22,
  username: 'root',
  password: process.env.VPS_PASSWORD,
};

conn.on('ready', () => {
  const cmd = `docker exec -i affiliate-gadget-app node -e "
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient();
    async function run() {
      // Check ALL rooms that have service_reference messages
      const serviceRooms = await prisma.adminChatRoom.findMany({
        where: {
          messages: {
            some: {
              OR: [
                { messageType: 'service_reference' },
                { content: { contains: 'service_reference' } },
              ]
            }
          }
        },
        include: {
          messages: true,
          claimedBy: true,
          customer: true,
        }
      });
      console.log('=== ALL SERVICE REFERENCE ROOMS ===', serviceRooms.length);
      for (const r of serviceRooms) {
        let targetMitraUserId = null;
        for (const m of r.messages) {
          if (m.messageType === 'service_reference' || m.content.includes('service_reference')) {
            try {
              const p = JSON.parse(m.content);
              if (p.mitraId) {
                const mp = await prisma.mitra.findFirst({ where: { OR: [{ id: p.mitraId }, { userId: p.mitraId }] } });
                if (mp) targetMitraUserId = mp.userId;
              }
            } catch {}
          }
        }
        console.log({
          roomId: r.id,
          customer: r.customer?.name,
          storeId: r.storeId,
          orderId: r.orderId,
          claimedById: r.claimedById,
          claimedByName: r.claimedBy?.name,
          claimedByRole: r.claimedBy?.role,
          targetMitraUserId,
        });
        if (targetMitraUserId && (r.storeId !== null || r.orderId !== null || r.claimedById !== targetMitraUserId)) {
          await prisma.adminChatRoom.update({
            where: { id: r.id },
            data: {
              storeId: null,
              orderId: null,
              claimedById: targetMitraUserId,
            }
          });
          console.log('AUTO-FIXED service room:', r.id, '-> Mitra userId:', targetMitraUserId);
        }
      }
      
      const allUsers = await prisma.user.findMany({
        where: { name: { contains: 'Hafiyan' } }
      });
      console.log('=== ALL HAFIYAN USERS ===', allUsers.map(u => ({ id: u.id, name: u.name, role: u.role, email: u.email, storeId: u.storeId })));
    }
    run().then(() => prisma.\\$disconnect());
  "`;

  conn.exec(cmd, (err, stream) => {
    if (err) throw err;
    stream.on('data', (d) => process.stdout.write(d));
    stream.stderr.on('data', (d) => process.stderr.write(d));
    stream.on('close', () => conn.end());
  });
}).connect(config);
