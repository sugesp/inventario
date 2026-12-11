using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Persistence.Context;

namespace Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261211170000_AddImpedimentoEEstado")]
public class AddImpedimentoEEstado : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "MotivoImpedimentoEEstado",
            table: "ItensInventariados",
            type: "varchar(2000)",
            maxLength: 2000,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "MotivoUltimaReversaoImpedimentoEEstado",
            table: "ItensInventariados",
            type: "varchar(2000)",
            maxLength: 2000,
            nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "MotivoImpedimentoEEstado", table: "ItensInventariados");
        migrationBuilder.DropColumn(name: "MotivoUltimaReversaoImpedimentoEEstado", table: "ItensInventariados");
    }
}
