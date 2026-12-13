import type { Metadata } from 'next';

/** English titles and descriptions used until an SEO specialist saves their own in the console. */
export const defaults: Record<string, Metadata> = {
  home: {
    title: '911 Service — Appliance Repair, Electricians & CCTV in Yerevan',
    description: 'Coffee machine and robot vacuum repair, home electricians, EV charger and security camera installation in Yerevan. Price agreed upfront, up to 6-month warranty.',
    keywords: ['appliance repair Yerevan', 'coffee machine repair Yerevan', 'electrician Yerevan', 'EV charger installation Armenia', 'CCTV installation Yerevan'],
  },
  'services.kofei-aparatneri-veranorogum': {
    title: 'Coffee Machine Repair in Yerevan — DeLonghi, Jura, Saeco | 911 Service',
    description: 'Coffee machine repair in Yerevan for DeLonghi, Jura, Saeco, Philips, Nespresso and more. Pickup from home, genuine parts, up to 6-month warranty.',
    keywords: ['coffee machine repair Yerevan', 'DeLonghi repair', 'Jura repair', 'Saeco repair', 'Nespresso repair', 'ремонт кофемашин Ереван', 'սրճեփ մեքենաների վերանորոգում', 'կոֆեի ապարատների վերանորոգում'],
  },
  'services.elektriki-carayutyun': {
    title: 'Electrician at Home in Yerevan — Sockets, Breakers, Wiring | 911 Service',
    description: 'Call an electrician to your home in Yerevan: socket and switch replacement, circuit breakers and panels, wiring and electrical installation.',
    keywords: ['electrician Yerevan', 'electrician at home', 'circuit breaker installation', 'socket replacement', 'электрик на дом Ереван', 'էլեկտրիկ Երևան'],
  },
  'services.robot-poshekulneri-veranorogum': {
    title: 'Robot Vacuum Repair in Yerevan — Xiaomi, Roborock, iRobot | 911 Service',
    description: 'Robot vacuum repair in Yerevan: batteries, navigation sensors, motors and charging docks for Xiaomi, Roborock, iRobot, Dreame and Ecovacs.',
    keywords: ['robot vacuum repair Yerevan', 'Roborock repair', 'Xiaomi robot vacuum repair', 'ремонт робота-пылесоса Ереван', 'ռոբոտ փոշեկուլի վերանորոգում'],
  },
  'services.elektromeqenaneri-licqavorichner': {
    title: 'EV Charger Installation in Yerevan — Home Charging Stations | 911 Service',
    description: 'Home EV charger installation in Yerevan: dedicated power line, protection, smart charging setup and repair of charging stations.',
    keywords: ['EV charger installation Yerevan', 'electric car charger Armenia', 'wallbox installation', 'установка зарядки электромобиля Ереван'],
  },
  'services.tesaxcikneri-texadrum': {
    title: 'Security Camera Installation in Yerevan — CCTV Systems | 911 Service',
    description: 'CCTV and security camera installation in Yerevan: IP and Wi-Fi cameras, NVR/DVR recorders, phone viewing and maintenance for homes and businesses.',
    keywords: ['security camera installation Yerevan', 'CCTV Yerevan', 'Hikvision installation', 'установка видеонаблюдения Ереван', 'տեսախցիկների տեղադրում'],
  },
  about: {
    title: 'About 911 Service — Repair Technicians in Yerevan',
    description: 'A team of technicians in Yerevan repairing home appliances and doing electrical work for over 10 years.',
  },
  contact: {
    title: 'Contact 911 Service — Request a Repair in Yerevan',
    description: 'Call, message on WhatsApp or send a repair request with photos. We answer every day.',
  },
};
